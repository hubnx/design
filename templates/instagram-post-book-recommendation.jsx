<Frame name="Book recommendation" w={1080} h={1080} flex="col" p={52} gap={26} bg="#1B3B4B">
  <Frame name="Folio ⇄" w="fill" h="fill" flex="row" p={44} gap={40} rounded={32} bg="#F6EFE6" items="center">
    <Rectangle name="Book cover photo?" w="fill" h="fill" rounded={18} bg={linearGradient([['#2E5E73', 0], ['#5C8FA1', 0.5], ['#D9B08C', 1]], { transform: [[0.6, 0.8, 0], [-0.8, 0.6, 0.5]] })} />
    <Frame name="Review" w="fill" h="hug" flex="col" gap={18}>
      <Frame name="Pick badge?" w="hug" h="hug" flex="row" px={18} py={8} rounded={8} bg="#882436">
        <Text name="Shelf label" size={18} font="Inter" weight={700} letterSpacing={2} color="#F6EFE6">MAY STAFF PICK</Text>
      </Frame>
      <Text name="Book title" w="fill" size={64} font="Playfair Display" weight={700} lineHeight="104%" color="#172B36">The Glass Harbour</Text>
      <Text name="Author" w="fill" size={28} font="Inter" weight={600} color="#882436">Clara Osei</Text>
      <Text name="Edition and price" w="fill" size={22} font="Inter" weight={500} color="#3B525E">Paperback · 284 pages · £11.99</Text>
      <Rectangle name="Divider?" w={72} h={3} bg="#882436" />
      <Text name="Review quote?" w="fill" size={28} font="Lora" weight={500} italic={true} lineHeight="135%" color="#172B36">“A taut winter mystery set in a Cornish lighthouse — impossible to put down after chapter three.”</Text>
      <Text name="Staff note" w="fill" size={20} font="Inter" weight={500} color="#3B525E">Chosen by Maya · Reserve a copy at the desk</Text>
    </Frame>
  </Frame>
  <Frame name="Bookshop bar" w="fill" h="hug" flex="row" justify="between" items="center" gap={16}>
    <Text name="Bookshop" w="fill" size={24} font="Inter" weight={700} color="#F6EFE6">Lantern Books · 9 Quill St, Exeter</Text>
    <Text name="Bookshop website" size={22} font="Inter" weight={500} color="#C8DFE8">lanternbooks.example</Text>
  </Frame>
</Frame>
