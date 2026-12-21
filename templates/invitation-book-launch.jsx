<Frame name="Book launch invitation" w={480} h={672} flex="col" bg="#331830">
  <Frame name="Reading ⇄" w="fill" h="fill" flex="col">
    <Frame name="Jacket" w="fill" h="fill" flex="row" bg="#FF7654">
      <Rectangle name="Spine" w={14} h="fill" bg="#AD3726" />
      <Frame name="Title page ⇄" w="fill" h="fill" flex="col" px={26} py={22} gap={10} justify="center">
        <Frame name="Book" w="fill" h="hug" flex="col" gap={10} justify="center">
          <Text name="Event" w="fill" font="Montserrat" size={15} weight={700} letterSpacing="15%" color="#331830">BOOK LAUNCH</Text>
          <Text name="Title" w="fill" font="Playfair Display" size={58} weight={700} lineHeight="118%" color="#331830">A Map of Salt</Text>
          <Text name="Author" w="fill" font="Playfair Display" size={26} italic color="#331830">by Iris Vega</Text>
        </Frame>
        <Rectangle name="Coast photo?" w="fill" h="fill" minH={56} fills={[linearGradient([['#FBE6BC', 0], ['#F2AD8F', 0.45], ['#826184', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      </Frame>
    </Frame>
    <Frame name="Bookshop" w="fill" h="hug" flex="col" px={32} py={24} gap={15} justify="center">
      <Text name="Tagline?" w="fill" font="Playfair Display" size={21} italic color="#FFBEA6">A reading and conversation with Iris</Text>
      <Frame name="Visit" w="fill" h="hug" flex="col" gap={5}>
        <Text name="Date and time" w="fill" font="Montserrat" weight={700} size={19} color="#FFF4DF">Thursday, March 11 at 7 pm</Text>
        <Text name="Venue" w="fill" font="Montserrat" size={16} color="#FFF4DF">Reed Books · 90 Quill Street, Oakland</Text>
      </Frame>
      <Rectangle name="Rule?" w="fill" h={1} bg="#FF7654" />
      <Text name="Admission" w="fill" font="Montserrat" size={15} weight={600} color="#FFBEA6">Free entry · Call (510) 555-0175 to save a seat</Text>
    </Frame>
  </Frame>
</Frame>
