CREATE TABLE dbo.seating_layouts (
    id          INT IDENTITY(1,1) NOT NULL,
    title       NVARCHAR(200)     NOT NULL,
    min_guests  INT               NOT NULL,
    max_guests  INT               NOT NULL,
    image_url   NVARCHAR(500)     NULL,
    is_active   BIT               NOT NULL CONSTRAINT DF_seating_layouts_is_active DEFAULT (1),

    CONSTRAINT PK_seating_layouts PRIMARY KEY (id),
    CONSTRAINT CK_seating_layouts_title_not_empty
        CHECK (LEN(LTRIM(RTRIM(title))) > 0),
    CONSTRAINT CK_seating_layouts_guests
        CHECK (min_guests > 0 AND max_guests >= min_guests)
);
GO

CREATE TABLE dbo.menus (
    id               INT IDENTITY(1,1) NOT NULL,
    title            NVARCHAR(200)     NOT NULL,
    category         NVARCHAR(50)      NOT NULL,
    event_types      NVARCHAR(500)     NULL,
    price_per_person DECIMAL(10,2)     NOT NULL,
    description      NVARCHAR(MAX)     NULL,
    image_url        NVARCHAR(500)     NULL,
    is_active        BIT               NOT NULL CONSTRAINT DF_menus_is_active DEFAULT (1),

    CONSTRAINT PK_menus PRIMARY KEY (id),
    CONSTRAINT CK_menus_title_not_empty
        CHECK (LEN(LTRIM(RTRIM(title))) > 0),
    CONSTRAINT CK_menus_category
        CHECK (category IN (N'банкетное', N'постное', N'поминальное')),
    CONSTRAINT CK_menus_price
        CHECK (price_per_person >= 0)
);
GO

CREATE TABLE dbo.booking_requests (
    id                BIGINT IDENTITY(1,1) NOT NULL,
    event_type        NVARCHAR(100)        NULL,
    custom_event      NVARCHAR(500)        NULL,
    guests_count      INT                  NOT NULL,
    layout_id         INT                  NULL,
    menu_id           INT                  NULL,
    total_menu_price  DECIMAL(12,2)        NULL,
    need_church_help  BIT                  NOT NULL CONSTRAINT DF_booking_need_church_help DEFAULT (0),
    event_date        DATE                 NULL,
    event_time        TIME(0)              NULL,
    client_name       NVARCHAR(200)        NOT NULL,
    client_phone      NVARCHAR(50)         NOT NULL,
    comment           NVARCHAR(MAX)        NULL,
    status            NVARCHAR(30)         NOT NULL CONSTRAINT DF_booking_status DEFAULT (N'новая'),
    created_at        DATETIME2(0)         NOT NULL CONSTRAINT DF_booking_created_at DEFAULT (SYSDATETIME()),

    CONSTRAINT PK_booking_requests PRIMARY KEY (id),

    CONSTRAINT CK_booking_client_name_not_empty
        CHECK (LEN(LTRIM(RTRIM(client_name))) > 0),
    CONSTRAINT CK_booking_client_phone_not_empty
        CHECK (LEN(LTRIM(RTRIM(client_phone))) >= 5),
    CONSTRAINT CK_booking_guests_count
        CHECK (guests_count > 0),
    CONSTRAINT CK_booking_total_menu_price
        CHECK (total_menu_price IS NULL OR total_menu_price >= 0),
    CONSTRAINT CK_booking_status
        CHECK (status IN (N'новая', N'в работе', N'подтверждена')),

    CONSTRAINT FK_booking_layout
        FOREIGN KEY (layout_id) REFERENCES dbo.seating_layouts(id)
        ON DELETE SET NULL,
    CONSTRAINT FK_booking_menu
        FOREIGN KEY (menu_id) REFERENCES dbo.menus(id)
        ON DELETE SET NULL
);
GO

CREATE INDEX IX_booking_requests_status
    ON dbo.booking_requests(status);
CREATE INDEX IX_booking_requests_created_at
    ON dbo.booking_requests(created_at);
CREATE INDEX IX_booking_requests_event_date
    ON dbo.booking_requests(event_date);
CREATE INDEX IX_booking_requests_layout_id
    ON dbo.booking_requests(layout_id);
CREATE INDEX IX_booking_requests_menu_id
    ON dbo.booking_requests(menu_id);
GO

INSERT INTO dbo.seating_layouts
    (title, min_guests, max_guests, image_url, is_active)
VALUES
    (N'П-образная',         10, 15, N'/uploads/layouts/p-shaped.jpg',     1),
    (N'Круглая / овальная',  15, 25, N'/uploads/layouts/round.jpg',       1),
    (N'Банкетная линия',     25, 40, N'/uploads/layouts/banquet-line.jpg', 1),
    (N'У-образная',           8, 12, N'/uploads/layouts/u-shaped.jpg',     1);
GO

INSERT INTO dbo.menus
    (title, category, event_types, price_per_person, description, image_url, is_active)
VALUES
    (N'Банкет классический',
     N'банкетное',
     N'свадьба, юбилей, корпоратив',
     2500.00,
     N'Холодные закуски, салаты, горячее на выбор, десерт, напитки.',
     N'/uploads/menus/banquet-classic.jpg',
     1),
    (N'Банкет премиум',
     N'банкетное',
     N'свадьба, юбилей',
     3900.00,
     N'Расширенная закусочная линия, несколько горячих блюд, десертный стол.',
     N'/uploads/menus/banquet-premium.jpg',
     1),
    (N'Постное меню',
     N'постное',
     N'постные мероприятия, поминальный обед',
     1800.00,
     N'Постные салаты, суп, овощное горячее, выпечка, морс.',
     N'/uploads/menus/lenten.jpg',
     1),
    (N'Поминальный обед',
     N'поминальное',
     N'поминки',
     1500.00,
     N'Кутья, блины, поминальный суп, второе, компот.',
     N'/uploads/menus/memorial.jpg',
     1);
GO
